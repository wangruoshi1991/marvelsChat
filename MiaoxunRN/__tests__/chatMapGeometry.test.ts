import {
  chatMapLatitudeLimit,
  chatMapTiles,
  moveChatMap,
} from '../src/features/messages/chatMapGeometry';

describe('chat location map projection', () => {
  it('moves the center in the intended direction and reverses without changing the chosen label', () => {
    const start = {
      latitude: 31.2304,
      longitude: 121.4737,
      label: 'Old label',
    };
    const moved = moveChatMap(start, 16, { x: 116, y: -70 });
    expect(moved.latitude).toBeLessThan(start.latitude);
    expect(moved.longitude).toBeLessThan(start.longitude);
    expect(moved.label).toBeUndefined();
    const restored = moveChatMap(moved, 16, { x: -116, y: 70 });
    expect(restored.latitude).toBeCloseTo(start.latitude, 10);
    expect(restored.longitude).toBeCloseTo(start.longitude, 10);
  });

  it('wraps valid tile columns at the antimeridian and clamps latitude at the poles', () => {
    const start = { latitude: 0, longitude: 179.999 };
    expect(moveChatMap(start, 3, { x: -100, y: 0 }).longitude).toBeLessThan(
      -150,
    );
    expect(moveChatMap(start, 3, { x: 0, y: 6000 }).latitude).toBeCloseTo(
      chatMapLatitudeLimit,
      10,
    );
    const tiles = chatMapTiles(
      start,
      3,
      { width: 400, height: 250 },
      { x: 0, y: 0 },
    );
    expect(tiles.map(tile => tile.x)).toEqual(expect.arrayContaining([0, 7]));
    expect(
      tiles.every(
        tile => tile.x >= 0 && tile.x < 8 && tile.y >= 0 && tile.y < 8,
      ),
    ).toBe(true);
  });
});
