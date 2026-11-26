export const messageMenuHeight = 72;
export const messageMenuMinimumTargetSize = 44;

export function scaledMessageMenuHeight(fontScale: number) {
  return messageMenuHeight + Math.ceil(Math.max(0, fontScale - 1) * 32);
}

export type MessageMenuFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MeasureMessageMenuSource = (
  report: (frame: MessageMenuFrame | null) => void,
) => void;

export function messageMenuGeometry(
  point: { x: number; y: number },
  isMine: boolean,
  message: MessageMenuFrame,
  frame: MessageMenuFrame,
  fontScale = 1,
) {
  const minimumHeight = messageMenuMinimumTargetSize + 2;
  const edgeInset = Math.min(
    8,
    Math.max(0, (frame.height - minimumHeight) / 2),
  );
  const horizontalInset = 12;
  const menuWidth = Math.min(
    360,
    Math.max(0, frame.width - horizontalInset * 2),
  );
  const toolbarHeight = scaledMessageMenuHeight(fontScale);
  // Keep the menu visually attached to the bubble while leaving room for the
  // arrow. A larger gap makes reply/delete appear detached on compact phones.
  const menuGap = 8;
  const x = Math.min(
    Math.max(point.x - frame.x - menuWidth / 2, horizontalInset),
    Math.max(horizontalInset, frame.width - menuWidth - horizontalInset),
  );
  const messageTop = message.y - frame.y;
  const messageBottom = messageTop + message.height;
  const spaceAbove = messageTop - edgeInset - menuGap;
  const spaceBelow = frame.height - messageBottom - edgeInset - menuGap;
  const prefersBelow = point.y - frame.y >= frame.height / 2;
  const preferredSpace = prefersBelow ? spaceBelow : spaceAbove;
  const otherSpace = prefersBelow ? spaceAbove : spaceBelow;
  const usePreferredSide =
    preferredSpace >= toolbarHeight || preferredSpace >= otherSpace;
  const below = usePreferredSide ? prefersBelow : !prefersBelow;
  const arrowPlacement: 'top' | 'bottom' = below ? 'top' : 'bottom';
  const availableSpace = below ? spaceBelow : spaceAbove;
  const anchored = availableSpace >= toolbarHeight;
  const height = Math.max(
    0,
    Math.min(toolbarHeight, frame.height - edgeInset * 2),
  );
  const menuY = below ? messageBottom + menuGap : messageTop - menuGap - height;
  return {
    x,
    y: anchored ? menuY : edgeInset,
    isMine,
    arrowPlacement,
    anchored,
    menuWidth,
    height,
    viewportHeight: frame.height,
    anchorSpace: anchored ? availableSpace : undefined,
    fontScale: Math.max(1, fontScale),
    arrowLeft: Math.min(
      Math.max(point.x - frame.x - x - 6.5, 14),
      Math.max(0, menuWidth - 20),
    ),
  };
}
