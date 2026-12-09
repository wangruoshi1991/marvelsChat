import {
  focusManager,
  onlineManager,
  useQueryClient,
} from '@tanstack/react-query';
import React from 'react';
import { AppState } from 'react-native';
import type { AppStateStatus } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { MobileQueryProvider } from '../src/shared/query/MobileQueryProvider';
import { mobileQueryClient } from '../src/shared/query/mobileQueryClient';
import {
  createMobileQueryScope,
  mobileSessionQueryKey,
  retireMobileQueryScope,
} from '../src/shared/query/mobileQuerySession';
import { trackRealtimeQueryTransport } from '../src/shared/query/realtimeQueryTransport';
import { invalidateTaskQueries } from '../src/shared/query/taskQueryEvents';
import { useMobilePolling } from '../src/shared/query/useMobilePolling';

let renderer: TestRenderer.ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  mobileQueryClient.clear();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('the root provides the mobile client and tracks foreground and the current socket', async () => {
  const previousState = AppState.currentState;
  AppState.currentState = 'inactive';
  let changeState: (state: AppStateStatus) => void = () => {};
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    changeState = listener;
    return { remove };
  });
  function ReadClient() {
    expect(useQueryClient()).toBe(mobileQueryClient);
    return null;
  }

  try {
    await act(async () => {
      renderer = TestRenderer.create(
        <MobileQueryProvider>
          <ReadClient />
        </MobileQueryProvider>,
      );
    });
    expect(focusManager.isFocused()).toBe(false);
    changeState('active');
    expect(focusManager.isFocused()).toBe(true);
    changeState('background');
    expect(focusManager.isFocused()).toBe(false);

    const first = trackRealtimeQueryTransport();
    expect(onlineManager.isOnline()).toBe(false);
    first.setOnline(true);
    expect(onlineManager.isOnline()).toBe(true);
    const second = trackRealtimeQueryTransport();
    first.setOnline(true);
    first.dispose();
    expect(onlineManager.isOnline()).toBe(false);
    second.setOnline(true);
    expect(onlineManager.isOnline()).toBe(true);
    second.setOnline(false);
    expect(onlineManager.isOnline()).toBe(false);
    second.dispose();
    expect(onlineManager.isOnline()).toBe(true);

    await act(async () => renderer?.unmount());
    renderer = undefined;
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    AppState.currentState = previousState;
  }
});

test('a disconnected realtime socket permits HTTP and preserves its errors', async () => {
  onlineManager.setOnline(false);
  const request = jest.fn().mockRejectedValue(new Error('server error'));

  await expect(
    mobileQueryClient.fetchQuery({ queryKey: ['failure'], queryFn: request }),
  ).rejects.toThrow('server error');
  expect(request).toHaveBeenCalledTimes(1);
  await expect(
    mobileQueryClient.fetchQuery({
      queryKey: ['success'],
      queryFn: async () => 'data',
    }),
  ).resolves.toBe('data');
});

test('retiring a query scope clears its cache and a late request cannot repopulate it', async () => {
  const oldScope = createMobileQueryScope();
  const newScope = createMobileQueryScope();
  const oldKey = mobileSessionQueryKey(oldScope, 'tasks');
  const newKey = mobileSessionQueryKey(newScope, 'tasks');
  let complete: (data: string[]) => void = () => {};
  const pending = mobileQueryClient
    .fetchQuery({
      queryKey: oldKey,
      queryFn: () => new Promise<string[]>(resolve => (complete = resolve)),
    })
    .catch(() => undefined);
  mobileQueryClient.setQueryData(newKey, ['current']);

  retireMobileQueryScope(oldScope);
  complete(['old']);
  await pending;

  expect(mobileQueryClient.getQueryState(oldKey)).toBeUndefined();
  expect(mobileQueryClient.getQueryData(newKey)).toEqual(['current']);
});

function TestPoller({
  enabled,
  initialDelayMs = 0,
  run,
  capture,
}: {
  enabled: boolean;
  initialDelayMs?: number;
  run: (signal: AbortSignal) => Promise<void>;
  capture?: (polling: ReturnType<typeof useMobilePolling>) => void;
}) {
  const polling = useMobilePolling({
    queryKey: ['tasks'],
    enabled,
    initialDelayMs,
    intervalMs: 3000,
    run,
  });
  capture?.(polling);
  return null;
}

test('polling preserves a delayed first read and leaves later intervals to Query', async () => {
  jest.useFakeTimers();
  focusManager.setFocused(true);
  const run = jest.fn().mockResolvedValue(undefined);
  await act(async () => {
    renderer = TestRenderer.create(
      <TestPoller enabled initialDelayMs={500} run={run} />,
    );
  });
  await act(async () => jest.advanceTimersByTime(499));
  expect(run).toHaveBeenCalledTimes(0);
  await act(async () => jest.advanceTimersByTime(1));
  expect(run).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(2999));
  expect(run).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(1));
  expect(run).toHaveBeenCalledTimes(2);
});

test('capability widens the poll interval, an event refreshes it, and a disconnect restores the shorter interval', async () => {
  jest.useFakeTimers();
  focusManager.setFocused(true);
  const connection = trackRealtimeQueryTransport();
  const run = jest.fn().mockResolvedValue(undefined);
  try {
    await act(async () => {
      connection.setOnline(true);
      connection.setTaskEvents(['tasks.changed', 'workspaces.changed']);
      renderer = TestRenderer.create(<TestPoller enabled run={run} />);
    });
    await act(async () => jest.advanceTimersByTime(3000));
    expect(run).toHaveBeenCalledTimes(1);
    await act(async () => invalidateTaskQueries('tasks', 'id'));
    expect(run).toHaveBeenCalledTimes(2);
    await act(async () => connection.setOnline(false));
    await act(async () => jest.advanceTimersByTime(3000));
    expect(run).toHaveBeenCalledTimes(3);
  } finally {
    connection.dispose();
  }
});

test('refresh joins an in-flight read and disabling the poller cancels it', async () => {
  const run = jest.fn((_signal: AbortSignal) => new Promise<void>(() => {}));
  let polling: ReturnType<typeof useMobilePolling> | undefined;
  const capture = (value: ReturnType<typeof useMobilePolling>) => {
    polling = value;
  };
  await act(async () => {
    renderer = TestRenderer.create(
      <TestPoller enabled run={run} capture={capture} />,
    );
  });
  const requestSignal = run.mock.calls[0][0];
  const pending = polling?.refresh();
  expect(run).toHaveBeenCalledTimes(1);

  await act(async () => {
    renderer?.update(
      <TestPoller enabled={false} run={run} capture={capture} />,
    );
  });
  await pending;
  expect(requestSignal.aborted).toBe(true);
  await polling?.refresh();
  expect(run).toHaveBeenCalledTimes(1);
});
