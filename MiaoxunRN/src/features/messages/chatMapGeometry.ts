import type { ChatLocation } from '../../models/api';

export const chatMapTileSize = 256;
export const chatMapLatitudeLimit = 85.05112877980659;
export const chatMapMinZoom = 2;
export const chatMapMaxZoom = 18;

type Point = { x: number; y: number };
type Size = { width: number; height: number };

const wrap = (value: number, limit: number) =>
  ((value % limit) + limit) % limit;
const clamp = (value: number, lower: number, upper: number) =>
  Math.max(lower, Math.min(upper, value));
const worldSize = (zoom: number) => chatMapTileSize * 2 ** zoom;

function project(location: ChatLocation, zoom: number) {
  const size = worldSize(zoom);
  const latitude = clamp(
    location.latitude,
    -chatMapLatitudeLimit,
    chatMapLatitudeLimit,
  );
  const sine = Math.sin((latitude * Math.PI) / 180);
  return {
    x: wrap(((location.longitude + 180) / 360) * size, size),
    y: clamp(
      (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size,
      0,
      size,
    ),
  };
}

export function moveChatMap(
  location: ChatLocation,
  zoom: number,
  offset: Point,
): ChatLocation {
  const point = project(location, zoom);
  const size = worldSize(zoom);
  const x = wrap(point.x - offset.x, size);
  const y = clamp(point.y - offset.y, 0, size);
  return {
    latitude:
      (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI,
    longitude: (x / size) * 360 - 180,
  };
}

export function chatMapTiles(
  location: ChatLocation,
  zoom: number,
  size: Size,
  offset: Point,
) {
  if (size.width <= 0 || size.height <= 0) return [];
  const center = project(location, zoom);
  const left = center.x - size.width / 2 - offset.x;
  const top = center.y - size.height / 2 - offset.y;
  const count = 2 ** zoom;
  const tiles = [];
  for (
    let y = Math.max(0, Math.floor(top / chatMapTileSize));
    y <=
    Math.min(count - 1, Math.floor((top + size.height - 1) / chatMapTileSize));
    y++
  ) {
    for (
      let x = Math.floor(left / chatMapTileSize);
      x <= Math.floor((left + size.width - 1) / chatMapTileSize);
      x++
    ) {
      tiles.push({
        key: `${zoom}:${x}:${y}`,
        x: wrap(x, count),
        y,
        left: x * chatMapTileSize - left,
        top: y * chatMapTileSize - top,
      });
    }
  }
  return tiles;
}
