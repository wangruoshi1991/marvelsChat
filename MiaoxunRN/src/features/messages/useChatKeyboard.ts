import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useKeyboardHandler } from 'react-native-keyboard-controller';
import { scheduleOnRN } from 'react-native-worklets';

// The chat surface already sits above the bottom safe area, so the keyboard
// only needs to lift it by the part that rises past that inset.
export function chatKeyboardInset(
  keyboardHeight: number,
  safeAreaBottom: number,
): number {
  'worklet';
  if (!Number.isFinite(keyboardHeight) || keyboardHeight <= 0) return 0;
  return Math.max(0, keyboardHeight - safeAreaBottom);
}

// Lifts the chat surface with the system keyboard. Frames come from
// react-native-keyboard-controller on the UI thread, so the composer tracks
// the keyboard per frame, including interactive (drag-to-dismiss) moves.
//
// `onWillResize` runs on the JS thread once per keyboard movement whose
// destination changes the inset, before the first frame, so the timeline can
// capture whether it should stay pinned to the latest message.
export function useChatKeyboard({
  safeAreaBottom,
  reduceMotion,
  onWillResize,
}: {
  safeAreaBottom: number;
  reduceMotion: boolean;
  onWillResize: () => void;
}) {
  const inset = useSharedValue(0);
  const destination = useSharedValue(0);

  useKeyboardHandler(
    {
      onStart: event => {
        'worklet';
        const next = chatKeyboardInset(event.height, safeAreaBottom);
        if (next !== destination.value) {
          destination.value = next;
          scheduleOnRN(onWillResize);
        }
        // Reduced motion settles at the destination instead of animating.
        if (reduceMotion) inset.value = next;
      },
      onMove: event => {
        'worklet';
        if (!reduceMotion)
          inset.value = chatKeyboardInset(event.height, safeAreaBottom);
      },
      onInteractive: event => {
        'worklet';
        inset.value = chatKeyboardInset(event.height, safeAreaBottom);
      },
      onEnd: event => {
        'worklet';
        const settled = chatKeyboardInset(event.height, safeAreaBottom);
        destination.value = settled;
        inset.value = settled;
      },
    },
    [safeAreaBottom, reduceMotion, onWillResize],
  );

  const surfaceStyle = useAnimatedStyle(() => ({
    marginBottom: inset.value,
  }));

  return { surfaceStyle };
}
