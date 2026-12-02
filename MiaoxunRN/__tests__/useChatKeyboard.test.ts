import { chatKeyboardInset } from '../src/features/messages/useChatKeyboard';

it('lifts the chat by the keyboard height above the bottom safe area', () => {
  expect(chatKeyboardInset(300, 34)).toBe(266);
  expect(chatKeyboardInset(300, 0)).toBe(300);
});

it('does not move the chat for a closed, hidden or invalid keyboard', () => {
  expect(chatKeyboardInset(0, 34)).toBe(0);
  expect(chatKeyboardInset(20, 34)).toBe(0);
  expect(chatKeyboardInset(-10, 34)).toBe(0);
  expect(chatKeyboardInset(Number.NaN, 34)).toBe(0);
});
