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
