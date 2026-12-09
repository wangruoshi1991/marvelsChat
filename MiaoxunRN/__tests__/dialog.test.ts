import { Alert } from 'react-native';
import { choose, confirm, notify } from '../src/shared/dialog';

function mockAlert() {
  return jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
}

afterEach(() => {
  jest.restoreAllMocks();
});

test('notify keeps the native default button and resolves when pressed', async () => {
  const alert = mockAlert();
  const notified = notify('Network error', 'Try again.');
  const [title, message, buttons] = alert.mock.lastCall!;

  expect([title, message]).toEqual(['Network error', 'Try again.']);
  expect(buttons).toHaveLength(1);
  expect(buttons?.[0].text).toBeUndefined();
  expect(buttons?.[0].style).toBeUndefined();
  expect(buttons?.[0].onPress).toEqual(expect.any(Function));
  buttons?.[0].onPress?.();
  await expect(notified).resolves.toBeUndefined();
});

test('confirm keeps cancel first and returns the accepted callback result to native callers', async () => {
  const alert = mockAlert();
  const cancel = jest.fn();
  const callbackResult = Promise.resolve();
  const accept = jest.fn(() => callbackResult);
  const dismiss = jest.fn();
  const confirmed = confirm({
    title: 'Remove draft?',
    message: 'The draft will be deleted.',
    destructive: true,
    cancel: { text: 'Keep editing', onPress: cancel },
    accept: { text: 'Remove', onPress: accept },
    options: { cancelable: true, onDismiss: dismiss },
  });
  const [title, message, buttons, options] = alert.mock.lastCall!;

  expect([title, message]).toEqual([
    'Remove draft?',
    'The draft will be deleted.',
  ]);
  expect(buttons?.map(({ text, style }) => ({ text, style }))).toEqual([
    { text: 'Keep editing', style: 'cancel' },
    { text: 'Remove', style: 'destructive' },
  ]);
  expect(options?.cancelable).toBe(true);
  expect(accept).toHaveBeenCalledTimes(0);
  expect(buttons?.[1].onPress?.()).toBe(callbackResult);
  expect(accept).toHaveBeenCalledTimes(1);
  buttons?.[1].onPress?.();
  buttons?.[0].onPress?.();
  options?.onDismiss?.();

  await expect(confirmed).resolves.toBe(true);
  expect(accept).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(0);
  expect(dismiss).toHaveBeenCalledTimes(0);
});

test.each(['cancel', 'dismiss'] as const)(
  'confirm resolves false on %s and calls only the matching callback',
  async event => {
    const alert = mockAlert();
    const cancel = jest.fn();
    const accept = jest.fn();
    const dismiss = jest.fn();
    const confirmed = confirm({
      title: 'Continue?',
      cancel: { text: 'Cancel', onPress: cancel },
      accept: { text: 'Continue', onPress: accept },
      options: { onDismiss: dismiss },
    });
    const [, , buttons, options] = alert.mock.lastCall!;

    expect(buttons?.[1].style ?? 'default').toBe('default');
    expect(options?.cancelable).not.toBe(true);
    if (event === 'cancel') buttons?.[0].onPress?.();
    else options?.onDismiss?.();
    buttons?.[1].onPress?.();

    await expect(confirmed).resolves.toBe(false);
    expect(accept).toHaveBeenCalledTimes(0);
    expect(cancel).toHaveBeenCalledTimes(event === 'cancel' ? 1 : 0);
    expect(dismiss).toHaveBeenCalledTimes(event === 'dismiss' ? 1 : 0);
  },
);

test('choose passes all buttons to native in their original order and resolves the original index', async () => {
  const alert = mockAlert();
  const selected = jest.fn();
  const chosen = choose({
    title: 'Visibility',
    buttons: [
      { text: 'Public' },
      { text: 'Friends', style: 'default' },
      { text: 'Only me' },
      { text: 'More', onPress: selected },
      { text: 'Cancel', style: 'cancel' },
    ],
  });
  const [title, message, buttons] = alert.mock.lastCall!;

  expect([title, message]).toEqual(['Visibility', undefined]);
  expect(buttons?.map(({ text, style }) => ({ text, style }))).toEqual([
    { text: 'Public' },
    { text: 'Friends', style: 'default' },
    { text: 'Only me' },
    { text: 'More' },
    { text: 'Cancel', style: 'cancel' },
  ]);
  buttons?.[3].onPress?.();
  await expect(chosen).resolves.toBe(3);
  expect(selected).toHaveBeenCalledTimes(1);
});

test.each(['cancel', 'dismiss'] as const)(
  'choose resolves null on %s',
  async event => {
    const alert = mockAlert();
    const chosen = choose({
      title: 'Image actions',
      buttons: [{ text: 'Save' }, { text: 'Cancel', style: 'cancel' }],
      options: { cancelable: true },
    });
    const [, , buttons, options] = alert.mock.lastCall!;

    if (event === 'cancel') buttons?.[1].onPress?.();
    else options?.onDismiss?.();
    await expect(chosen).resolves.toBeNull();
  },
);
