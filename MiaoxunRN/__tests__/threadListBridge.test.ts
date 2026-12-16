import { createThreadActionGuard } from '../src/features/messages/thread-list/threadListBridge';

test('counts duplicate opens per row and allows a new snapshot to reopen it', () => {
  const guard = createThreadActionGuard();
  expect(guard.acceptOpen('a', 1)).toBe(true);
  expect(guard.acceptOpen('b', 1)).toBe(true);
  expect(guard.acceptOpen('a', 1)).toBe(false);
  expect(guard.acceptOpen('a', 2)).toBe(true);
  expect(guard.droppedOpens).toBe(1);
});

test('read changes lock only the pending row and release on failure and success', async () => {
  const guard = createThreadActionGuard();
  const dispatch = jest
    .fn(async () => undefined)
    .mockRejectedValueOnce(new Error('write failed'));
  const first = guard.changeReadState('a', dispatch);
  const duplicate = guard.changeReadState('a', dispatch);
  const other = guard.changeReadState('b', dispatch);
  expect(dispatch.mock.calls).toEqual([
    ['a', 'unread'],
    ['b', 'unread'],
  ]);
  await expect(first).rejects.toThrow('write failed');
  await Promise.all([duplicate, other]);
  await guard.changeReadState('a', dispatch);
  await guard.changeReadState('b', dispatch);
  expect(dispatch).toHaveBeenCalledTimes(4);
});
