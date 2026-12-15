import React, { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import {
  createReceiptScope,
  resumeReceipts,
  suspendReceipts,
  useReceiptVisibility,
  type ReceiptScope,
} from '../src/features/messages/timeline/receiptVisibility';

type Conditions = Parameters<typeof useReceiptVisibility>[0];
let scope: ReceiptScope;
let tree: Renderer.ReactTestRenderer | undefined;
let current: ReturnType<typeof useReceiptVisibility>;
let changeState: (state: AppStateStatus) => void;
const originalState = AppState.currentState;
const read = jest.fn();

function Harness({
  sequence,
  ...conditions
}: Conditions & { sequence: number }) {
  const visibility = useReceiptVisibility(conditions);
  current = visibility;
  const { canRead, canReadNow } = visibility;
  useEffect(() => {
    if (sequence > 0 && canRead && canReadNow()) read(sequence);
  }, [canRead, canReadNow, sequence]);
  return null;
}

function render(sequence: number, conditions: Partial<Conditions> = {}) {
  const element = (
    <Harness
      scope={scope}
      token="test-session"
      currentUserId="account"
      threadId="chat"
      routeFocused
      interactive
      positioned
      sequence={sequence}
      {...conditions}
    />
  );
  act(() => {
    if (tree) tree.update(element);
    else tree = Renderer.create(element);
  });
}

beforeEach(() => {
  scope = createReceiptScope();
  read.mockClear();
  AppState.currentState = 'active';
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event, handler) => {
      changeState = handler;
      return { remove: jest.fn() };
    });
});

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  jest.restoreAllMocks();
  AppState.currentState = originalState;
});

test('background and inactive updates wait for foreground before reading the latest position', () => {
  AppState.currentState = 'background';
  render(1);
  expect(current.foreground).toBe(false);
  render(2);
  expect(read).not.toHaveBeenCalled();
  act(() => {
    AppState.currentState = 'active';
    changeState('active');
  });
  expect(read.mock.calls).toEqual([[2]]);
  const beforePause = current.canReadNow;
  act(() => {
    changeState('inactive');
    expect(beforePause()).toBe(false);
    AppState.currentState = 'inactive';
  });
  render(3);
  expect(read.mock.calls).toEqual([[2]]);
});

test.each([
  { routeFocused: false },
  { interactive: false },
  { positioned: false },
  { token: null },
  { currentUserId: undefined },
  { threadId: '' },
])(
  'blocks reads while visibility or identity is incomplete: %o',
  conditions => {
    render(1, conditions);
    expect(current.canRead).toBe(false);
    expect(current.canReadNow()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    render(2);
    expect(read.mock.calls).toEqual([[2]]);
  },
);

test('nested overlays suspend synchronously and resume at the latest message only', () => {
  render(1);
  const beforeOverlay = current.canReadNow;
  act(() => {
    suspendReceipts(scope);
    expect(beforeOverlay()).toBe(false);
    suspendReceipts(scope);
  });
  render(2);
  act(() => resumeReceipts(scope));
  expect(scope.isSuspended()).toBe(true);
  render(3);
  expect(read.mock.calls).toEqual([[1]]);
  act(() => resumeReceipts(scope));
  expect(read.mock.calls).toEqual([[1], [3]]);
  expect(current.canReadNow()).toBe(true);
});

test('a suspended scope cannot block or resume another conversation', () => {
  suspendReceipts(scope);
  render(1);
  const next = createReceiptScope();
  render(2, { scope: next, threadId: 'next' });
  expect(read.mock.calls).toEqual([[2]]);
  act(() => suspendReceipts(next));
  act(() => resumeReceipts(scope));
  render(3, { scope: next, threadId: 'next' });
  expect(read.mock.calls).toEqual([[2]]);
  act(() => resumeReceipts(next));
  expect(read.mock.calls).toEqual([[2], [3]]);
});

test('late callbacks cannot read after route, account, conversation or mount ownership changes', () => {
  render(0);
  const original = current.canReadNow;
  render(0, { routeFocused: false });
  render(0);
  expect(original()).toBe(false);
  const beforeSwitch = current.canReadNow;
  render(0, { currentUserId: 'other' });
  expect(beforeSwitch()).toBe(false);
  const beforeThread = current.canReadNow;
  render(0, { currentUserId: 'other', threadId: 'next' });
  expect(beforeThread()).toBe(false);
  const beforeUnmount = current.canReadNow;
  expect(beforeUnmount()).toBe(true);
  act(() => tree?.unmount());
  tree = undefined;
  expect(beforeUnmount()).toBe(false);
});
