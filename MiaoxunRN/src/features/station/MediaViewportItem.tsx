import React from 'react';
import { View, type ViewProps } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { type MediaViewport, useMediaVisibility } from './useMediaViewport';

export function MediaViewportItem({
  viewport,
  sectionTop,
  mediaEnabled,
  testID,
  style,
  children,
}: {
  viewport: MediaViewport;
  sectionTop: SharedValue<number | null>;
  mediaEnabled: boolean;
  testID?: string;
  style: ViewProps['style'];
  children: (loadMedia: boolean) => React.ReactNode;
}) {
  const { loadMedia, onLayout } = useMediaVisibility(
    viewport,
    sectionTop,
    mediaEnabled,
  );
  return (
    <View
      testID={testID}
      onLayout={mediaEnabled ? onLayout : undefined}
      style={style}
    >
      {children(loadMedia)}
    </View>
  );
}
