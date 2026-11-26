export function keyboardBottomInset(
  frame: { screenY: number; height: number },
  windowHeight: number,
  safeAreaBottom: number,
): number {
  // iOS may retain keyboard height in a hidden/offscreen frame. Only a
  // keyboard intersecting the bottom edge needs to move the composer.
  if (
    !Number.isFinite(frame.screenY) ||
    !Number.isFinite(frame.height) ||
    frame.height <= 0 ||
    frame.screenY + frame.height < windowHeight
  ) {
    return 0;
  }
  const overlap = Math.min(
    frame.height,
    Math.max(0, windowHeight - frame.screenY),
  );
  return Math.max(0, overlap - safeAreaBottom);
}

// Account for any space the Android window already removed for adjustResize.
export function androidKeyboardOverlap(
  frame: { screenY: number; height: number },
  chatBottom: number,
) {
  if (
    !Number.isFinite(chatBottom) ||
    !Number.isFinite(frame.screenY) ||
    !Number.isFinite(frame.height) ||
    frame.height <= 0
  )
    return 0;
  return Math.max(0, chatBottom - frame.screenY);
}
