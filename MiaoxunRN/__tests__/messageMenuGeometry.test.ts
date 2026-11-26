import {
  messageMenuGeometry,
  messageMenuHeight,
} from '../src/features/messages/messageMenuGeometry';

test('long-press arrow stays aligned after the menu is clamped on a narrow screen', () => {
  const frame = { x: 0, y: 100, width: 320, height: 500 };
  const message = { x: 10, y: 220, width: 300, height: 96 };
  const mine = messageMenuGeometry({ x: 300, y: 260 }, true, message, frame);
  const other = messageMenuGeometry({ x: 20, y: 260 }, false, message, frame);
  expect(mine.x).toBe(12);
  expect(Math.abs(mine.x + mine.arrowLeft + 6.5 - 300)).toBeLessThan(8);
  expect(other.x).toBe(12);
  expect(other.arrowLeft).toBeGreaterThanOrEqual(14);
});

test('menu opens below a bottom message without covering its sender row', () => {
  const frame = { x: 0, y: 120, width: 393, height: 800 };
  const message = { x: 0, y: 530, width: 393, height: 45 };
  const position = messageMenuGeometry(
    { x: 200, y: 550 },
    false,
    message,
    frame,
  );

  expect(position.arrowPlacement).toBe('top');
  expect(position.y).toBe(463);
  expect(position.y - 7).toBeGreaterThan(message.y - frame.y + message.height);
});

test('menu opens above an upper-half message when the toolbar fits', () => {
  const frame = { x: 0, y: 120, width: 393, height: 800 };
  const message = { x: 0, y: 470, width: 393, height: 82 };
  const position = messageMenuGeometry(
    { x: 200, y: 490 },
    false,
    message,
    frame,
  );

  expect(position.arrowPlacement).toBe('bottom');
  expect(position.y).toBe(270);
  expect(position.y + position.height + 7).toBeLessThanOrEqual(
    message.y - frame.y,
  );
});

test('menu keeps its preferred side even if the opposite side has more room', () => {
  const frame = { x: 0, y: 120, width: 393, height: 420 };
  const message = { x: 0, y: 275, width: 393, height: 72 };
  const position = messageMenuGeometry(
    { x: 200, y: 310 },
    false,
    message,
    frame,
  );

  expect(position.arrowPlacement).toBe('bottom');
  expect(position.y + position.height + 7).toBeLessThan(message.y - frame.y);
});

test('keeps the toolbar inside the available space on either side of a message', () => {
  const frame = { x: 16, y: 120, width: 288, height: 300 };
  const above = messageMenuGeometry(
    { x: 288, y: 308 },
    true,
    { x: 180, y: 291, width: 120, height: 100 },
    frame,
  );
  expect(above.anchored).toBe(true);
  expect(above.x + above.menuWidth).toBeLessThanOrEqual(frame.width - 12);
  expect(above.y).toBeGreaterThanOrEqual(8);

  const below = messageMenuGeometry(
    { x: 48, y: 181 },
    false,
    { x: 28, y: 147, width: 144, height: 86 },
    frame,
  );
  expect(below.anchored).toBe(true);
  expect(below.y + below.height).toBeLessThanOrEqual(frame.height - 8);
});

test('keeps the toolbar visible above a message near the composer', () => {
  const frame = { x: 0, y: 100, width: 412, height: 720 };
  const message = { x: 209, y: 719, width: 187, height: 46 };
  const position = messageMenuGeometry(
    { x: 320, y: 740 },
    true,
    message,
    frame,
  );

  expect(position.arrowPlacement).toBe('bottom');
  expect(position.height).toBe(messageMenuHeight);
  expect(position.y + position.height).toBe(message.y - frame.y - 8);
});

test('uses the available message area without an arrow when neither side fits the toolbar', () => {
  const frame = { x: 0, y: 0, width: 320, height: 180 };
  const position = messageMenuGeometry(
    { x: 180, y: 90 },
    true,
    { x: 60, y: 30, width: 250, height: 120 },
    frame,
  );
  expect(position).toMatchObject({
    anchored: false,
    y: 8,
    height: messageMenuHeight,
  });
});

test('allows room for larger text while preserving the toolbar anchor', () => {
  const frame = { x: 0, y: 0, width: 390, height: 300 };
  const message = { x: 32, y: 102, width: 200, height: 50 };
  const point = { x: 90, y: 130 };

  const regular = messageMenuGeometry(point, false, message, frame);
  const larger = messageMenuGeometry(point, false, message, frame, 2);

  expect(regular.arrowPlacement).toBe('bottom');
  expect(larger).toMatchObject({ anchored: true, arrowPlacement: 'top' });
  expect(larger.height).toBeGreaterThan(regular.height);
});

test('keeps a 44-point toolbar target in a short message area', () => {
  const position = messageMenuGeometry(
    { x: 90, y: 202 },
    false,
    { x: 32, y: 190, width: 150, height: 40 },
    { x: 0, y: 180, width: 320, height: 48 },
    2,
  );

  expect(position).toMatchObject({ anchored: false, y: 1, height: 46 });
});
