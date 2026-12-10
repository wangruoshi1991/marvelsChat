export const secondFloorGestureMinimum = {
  enter: 168,
  exitHandle: 128,
  exitContent: 160,
} as const;

export type SecondFloorPullPreview = {
  direction: 'down' | 'right';
  reduceMotion: boolean;
  distance: number;
};

export function secondFloorSettleDuration(duration: number, remaining: number) {
  'worklet';
  return duration + Math.round(duration * Math.min(1, Math.max(0, remaining)));
}

export function isDirectedDrag(
  direction: 'left' | 'right' | 'up' | 'down',
  dx: number,
  dy: number,
  distance: number,
) {
  'worklet';
  const horizontal = direction === 'left' || direction === 'right';
  const along = horizontal ? dx : dy;
  const across = horizontal ? dy : dx;
  const forward = direction === 'left' || direction === 'up' ? -along : along;
  return forward >= distance && forward > Math.abs(across) * 1.4;
}
