import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { styles } from '../../shared/styles';

export function ChatFullScreenSheet({
  children,
  id,
  backgroundColor,
  needsViewController,
  onRequestClose,
  onShow,
  onDismiss,
}: {
  children: React.ReactNode;
  id: string;
  backgroundColor: string;
  needsViewController?: boolean;
  onRequestClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <Sheet
      id={id}
      needsViewController={needsViewController}
      enterDuration={0}
      exitDuration={0}
      onRequestClose={onRequestClose}
      onShow={onShow}
      onDismiss={onDismiss}
    >
      <SafeAreaView style={[styles.chatSwipeSurface, { backgroundColor }]}>
        {children}
      </SafeAreaView>
    </Sheet>
  );
}
