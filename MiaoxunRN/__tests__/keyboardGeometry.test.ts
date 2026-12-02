import { androidKeyboardOverlap } from '../src/features/messages/keyboardGeometry';

test('Android moves only the portion of chat still covered after system resize', () => {
  const android = { screenY: 590, height: 240 };
  expect(androidKeyboardOverlap(android, 850)).toBe(260);
  expect(androidKeyboardOverlap(android, 590)).toBe(0);
  expect(androidKeyboardOverlap(android, 610)).toBe(20);
});
