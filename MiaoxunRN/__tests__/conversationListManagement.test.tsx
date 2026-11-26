import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as ReactNative from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import type { ChatThread } from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: () => true,
}));
jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));
jest.mock('../src/shared/gestures/useStablePanResponder', () => ({
  useStablePanResponder: (
    callbacks: {
      onMoveShouldSetPanResponder?: () => boolean;
      onPanResponderGrant?: () => void;
      onPanResponderMove?: () => void;
      onPanResponderRelease?: () => void;
    },
    enabled: boolean,
  ) => ({
    panHandlers: {
      onMoveShouldSetResponder: enabled
        ? callbacks.onMoveShouldSetPanResponder
        : undefined,
      onResponderGrant: enabled ? callbacks.onPanResponderGrant : undefined,
      onResponderMove: enabled ? callbacks.onPanResponderMove : undefined,
      onResponderRelease: enabled ? callbacks.onPanResponderRelease : undefined,
    },
  }),
}));

const first: ChatThread = {
  id: 'first',
  title: '小鱼',
  kind: 'direct',
  peerUserId: 'friend',
  avatarText: '鱼',
  pinned: false,
  unreadCount: 0,
  lastContent: '记录',
  messages: [],
};
const second: ChatThread = {
  ...first,
  id: 'second',
  title: '群聊',
  kind: 'group',
  peerUserId: undefined,
  groupId: 'group',
};
let renderer: Renderer.ReactTestRenderer;
const open = jest.fn();
const openUnreadMention = jest.fn();
const openGroupAnnouncement = jest.fn();
const manage = jest.fn(async () => undefined);
function screen(
  threads = [first, second],
  active = true,
  mentionEnabled = false,
  announcementEnabled = false,
  palette = palettes.light,
) {
  return (
    <ThreadListScreen
      active={active}
      token="test-session"
      palette={palette}
      language="zh"
      threads={threads}
      agents={[]}
      notices={[]}
      unreadNoticeCount={0}
      selectedMessageTab="chat"
      renderUserAvatar={() => <View />}
      onOpenThread={open}
      onOpenUnreadMention={mentionEnabled ? openUnreadMention : undefined}
      onOpenGroupAnnouncement={
        announcementEnabled ? openGroupAnnouncement : undefined
      }
      onManageConversation={manage}
      onOpenMessageActions={jest.fn()}
      onOpenSearch={jest.fn()}
      onSelectMessageTab={jest.fn()}
      onMarkNotificationRead={jest.fn()}
      onAcceptFriendRequest={jest.fn()}
      onRejectFriendRequest={jest.fn()}
      onOpenSecondFloor={jest.fn()}
    />
  );
}
const button = (id: string) =>
  renderer.root
    .findAllByProps({ testID: id })
    .find(node => typeof node.props.onPress === 'function');
const hasId = (testID: string) =>
  renderer.root.findAllByProps({ testID }).length > 0;
const container = (testID: string) =>
  renderer.root
    .findAllByProps({ testID })
    .find(node => node.props.pointerEvents);
const gestureRow = (id: string) =>
  renderer.root
    .findAllByProps({ testID: `conversation-gesture-${id}` })
    .find(item => item.props.onResponderRelease)!;
const swipe = (id: string, dx = -85, dy = 2, vx = -1) => {
  const node = gestureRow(id);
  act(() => {
    node.props.onResponderGrant();
    node.props.onResponderRelease({}, { dx, dy, vx });
  });
};
const press = (id: string) => act(async () => button(id)!.props.onPress());

beforeEach(async () => {
  open.mockClear();
  openUnreadMention.mockClear();
  openGroupAnnouncement.mockClear();
  manage.mockClear();
  await act(async () => {
    renderer = Renderer.create(screen());
  });
});

test('the announcement opens its own detail while the row and mention keep independent actions', async () => {
  const group = {
    ...second,
    groupMembershipStatus: 'active' as const,
    groupAnnouncementVersion: 1,
    groupAnnouncementUnread: true,
    unreadMentionCount: 1,
  };
  await act(async () => renderer.update(screen([group], true, true, true)));
  const previewLine = renderer.root
    .findAllByProps({ testID: 'conversation-preview-second' })
    .find(node => node.type === View)!;
  expect(StyleSheet.flatten(previewLine.props.style).flexWrap).toBe('wrap');
  const summary = previewLine
    .findAllByType(Text)
    .find(node => React.Children.toArray(node.props.children).includes('记录'));
  expect(StyleSheet.flatten(summary?.props.style).flexBasis).toBe('26%');
  for (const testID of [
    'conversation-announcement-second',
    'conversation-mention-second',
  ]) {
    const action = previewLine
      .findAllByProps({ testID })
      .find(node => typeof node.props.style === 'function')!;
    const style = StyleSheet.flatten(action.props.style({ pressed: false }));
    expect(style).toMatchObject({ minHeight: 44, minWidth: 44 });
    expect(style.maxWidth).toBe('100%');
    expect(style.backgroundColor).toBeUndefined();
  }
  const event = { stopPropagation: jest.fn() };
  await act(async () =>
    button('conversation-announcement-second')!.props.onPress(event),
  );
  expect(event.stopPropagation).toHaveBeenCalled();
  expect(openGroupAnnouncement).toHaveBeenCalledWith(group);
  expect(open).not.toHaveBeenCalled();
  expect(openUnreadMention).not.toHaveBeenCalled();
  expect(hasId('conversation-mention-second')).toBe(true);
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledWith(group);

  await act(async () =>
    renderer.update(
      screen([{ ...group, groupAnnouncementUnread: false }], true, true, true),
    ),
  );
  expect(hasId('conversation-announcement-second')).toBe(false);
  expect(hasId('conversation-mention-second')).toBe(true);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.restoreAllMocks();
});

test('large text keeps both unread badges in flow and reports the full count', async () => {
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
    width: 375,
    height: 667,
    scale: 2,
    fontScale: 2,
  });
  await act(async () =>
    renderer.update(
      screen(
        [{ ...first, unreadCount: 500 }],
        true,
        false,
        false,
        xunV3Palette(palettes.light),
      ),
    ),
  );
  const preview = renderer.root
    .findAllByProps({ testID: 'conversation-preview-first' })
    .find(node => node.type === View)!;
  const badge = preview
    .findAllByProps({ testID: 'conversation-unread-indicator-first' })
    .find(node => node.type === View)!;
  expect(StyleSheet.flatten(badge.props.style).position).toBeUndefined();
  expect(StyleSheet.flatten(badge.props.style).height).toBeUndefined();
  expect(
    button('conversation-row-first')?.props.accessibilityValue.text,
  ).toContain('500 条未读');
  const chatTab = renderer.root
    .findAllByProps({ accessibilityRole: 'tab' })
    .find(node => node.props.accessibilityState.selected)!;
  expect(chatTab.props.accessibilityValue.text).toBe('500 条未读');
});

test('opens on tap, reveals just one row on swipe, and dismisses the reveal on a row tap', async () => {
  await press('conversation-row-first');
  expect(open).toHaveBeenCalledWith(first);
  swipe('first');
  expect(
    container('conversation-swipe-actions-first')!.props.pointerEvents,
  ).toBe('auto');
  swipe('second');
  expect(
    container('conversation-swipe-actions-first')!.props.pointerEvents,
  ).toBe('none');
  expect(
    container('conversation-swipe-actions-second')!.props.pointerEvents,
  ).toBe('auto');
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledTimes(1);
  expect(
    container('conversation-swipe-actions-second')!.props.pointerEvents,
  ).toBe('none');
});

test('filters short and diagonal row flicks and only closes on a real reversing swipe', () => {
  const start = (dx: number, dy: number, numberActiveTouches = 1) =>
    gestureRow('first').props.onMoveShouldSetResponder(
      {},
      {
        dx,
        dy,
        numberActiveTouches,
      },
    );
  const visible = () =>
    container('conversation-swipe-actions-first')!.props.pointerEvents;
  expect(start(-20, 15)).toBe(false);
  expect(start(-20, 1, 2)).toBe(false);
  expect(start(20, 1)).toBe(false);
  expect(start(-20, 1)).toBe(true);
  swipe('first', -20, 1, -1.2);
  expect(visible()).toBe('none');
  const closed = gestureRow('first');
  act(() => {
    closed.props.onResponderGrant();
    closed.props.onResponderMove({}, { dx: -70, numberActiveTouches: 2 });
    closed.props.onResponderRelease({}, { dx: -80, dy: 0, vx: -1 });
  });
  expect(visible()).toBe('none');
  swipe('first', -34, 3, -0.8);
  expect(visible()).toBe('auto');
  expect(start(-20, 1)).toBe(false);
  swipe('first', 24, 3, 1.1);
  expect(visible()).toBe('auto');
  swipe('first', 54, 1, 0.1);
  expect(visible()).toBe('none');
});

test('unread mention control and accessibility action enter targeted navigation while the row still opens normally', async () => {
  const group = { ...second, unreadCount: 3, unreadMentionCount: 2 };
  await act(async () => renderer.update(screen([first, group], true, true)));

  const pressMention = () => {
    const event = { stopPropagation: jest.fn() };
    button('conversation-mention-second')!.props.onPress(event);
    expect(event.stopPropagation).toHaveBeenCalled();
  };
  swipe('second');
  await act(async () => pressMention());
  expect(openUnreadMention).not.toHaveBeenCalled();
  expect(
    container('conversation-swipe-actions-second')?.props.pointerEvents,
  ).toBe('none');
  await act(async () => pressMention());
  expect(openUnreadMention).toHaveBeenCalledWith(group);
  expect(open).not.toHaveBeenCalled();

  const row = button('conversation-row-second')!;
  expect(row.props.accessibilityActions).toContainEqual({
    name: 'unread-mention',
    label: '定位最早一条未读提及',
  });
  await act(async () =>
    row.props.onAccessibilityAction({
      nativeEvent: { actionName: 'unread-mention' },
    }),
  );
  expect(openUnreadMention).toHaveBeenCalledTimes(2);
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledWith(group);

  await act(async () => renderer.update(screen([first, group])));
  expect(hasId('conversation-mention-second')).toBe(true);
  expect(button('conversation-mention-second')).toBeUndefined();
});

test('shows a manual unread dot and never invokes hide or clear when confirmation is cancelled', async () => {
  await act(async () =>
    renderer.update(screen([{ ...first, manualUnread: true }, second])),
  );
  expect(hasId('conversation-unread-indicator-first')).toBe(true);
  swipe('first');
  expect(button('conversation-unread-first')!.props.accessibilityLabel).toBe(
    '标为已读',
  );
  await press('conversation-more-first');
  await press('conversation-menu-hide');
  await press('conversation-confirm-cancel');
  expect(manage).not.toHaveBeenCalled();
  await press('conversation-menu-clear');
  await press('conversation-confirm-submit');
  expect(manage).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'first' }),
    'clear',
  );
  expect(button('conversation-row-first')).toBeDefined();
  await act(async () =>
    renderer.update(screen([{ ...first, hidden: true }, second])),
  );
  expect(button('conversation-row-first')).toBeUndefined();
});

test('releases the second-floor gesture when a revealed row is hidden by another device', async () => {
  const canHandlePull = () =>
    renderer.root
      .findAllByProps({ testID: 'messages-pull-surface' })
      .some(node => node.props.onResponderRelease);
  expect(canHandlePull()).toBe(true);
  swipe('first');
  expect(canHandlePull()).toBe(false);
  await act(async () =>
    renderer.update(screen([{ ...first, hidden: true }, second])),
  );
  expect(button('conversation-row-first')).toBeUndefined();
  expect(canHandlePull()).toBe(true);
});
